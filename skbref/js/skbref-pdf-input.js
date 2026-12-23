/* ==========================================================================
   SKB REFERENCE CHECKER — pdf-input

   Reading a PDF: loading pdf.js with an integrity check, extracting each
   page's text and fonts, and the notice saying what a PDF cannot carry.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /*
      pdf.js is pinned to the last release that ships a UMD build, because this
      page is a plain script with no bundler and cdnjs carries only ES modules
      for 4.x and later. Text extraction is the part of the API that has stayed
      the same throughout, and the alternative — a dynamic import() — cannot
      carry an integrity hash, which the JSZip tag in the head sets the pattern
      for. Both hashes below were checked against the served bytes.
    */
    const PDFJS_VERSION = '3.11.174';
    const PDFJS_BASE = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/`;
    const PDFJS_INTEGRITY = {
      'pdf.min.js': 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==',
      'pdf.worker.min.js': 'sha512-BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw=='
    };
    let pdfjsPromise = null;

    /*
      The worker cannot be started straight from the CDN, because a classic
      Worker script must be same-origin. It is fetched, checked against the same
      hash a script tag would have enforced, and started from a blob — keeping
      integrity rather than trading it for a working worker.

      The worker is constructed here and handed to pdf.js as a port, rather than
      giving pdf.js the blob URL to open itself. That matters: given a URL it
      considers cross-origin, pdf.js wraps it in a second blob that calls
      importScripts() on the first. On a page opened from the filesystem the
      blob URL is `blob:null/...`, and a worker started from a blob cannot
      importScripts a null-origin blob — so the worker died on every PDF with

          Failed to execute 'importScripts' on 'WorkerGlobalScope'
          The script at 'blob:null/...' failed to load

      pdf.js recovered by parsing on the main thread, so the analysis was right
      and only the speed and the alarming error were wrong. Constructing the
      worker directly avoids the wrapper, and works both from a server and from
      a file:// page.
    */
    async function createPdfWorker() {
      const name = 'pdf.worker.min.js';
      const response = await fetch(PDFJS_BASE + name, { mode: 'cors' });
      if (!response.ok) throw new Error(`Could not load ${name} (HTTP ${response.status})`);
      const bytes = await response.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-512', bytes);
      const encoded = 'sha512-' + btoa(String.fromCharCode(...new Uint8Array(digest)));
      if (encoded !== PDFJS_INTEGRITY[name]) {
        throw new Error(`${name} did not match its expected integrity hash and was not run.`);
      }
      const worker = new Worker(URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' })));
      /*
        Handled here so it cannot reach window.onerror. A worker that dies is a
        loss of speed, not of correctness — pdf.js carries on by parsing on the
        main thread — and telling the reader the page has stopped working would
        be false.
      */
      worker.onerror = event => {
        ignoreFailure('pdf-worker', new Error(event.message || 'worker failed; parsing on the main thread'));
      };
      return worker;
    }

    function loadPdfJs() {
      if (!pdfjsPromise) {
        pdfjsPromise = (async () => {
          await loadScript(PDFJS_BASE + 'pdf.min.js', PDFJS_INTEGRITY['pdf.min.js']);
          const library = window.pdfjsLib;
          if (!library) throw new Error('pdf.js loaded but did not register itself.');
          try {
            library.GlobalWorkerOptions.workerPort = await createPdfWorker();
          } catch (error) {
            /* Without a worker pdf.js parses on the main thread: slower on a
               long report, but the text it produces is the same. */
            ignoreFailure('pdf-worker-setup', error);
            library.GlobalWorkerOptions.workerPort = null;
            library.GlobalWorkerOptions.workerSrc = '';
          }
          return library;
        })().catch(error => { pdfjsPromise = null; throw error; });
      }
      return pdfjsPromise;
    }

    /*
      Bold and italic live in the embedded fonts, and pdf.js publishes those to
      page.commonObjs — but only while building an operator list, not while
      extracting text. So the operator list is requested too and thrown away;
      without it every font lookup misses and every italic run reads as
      upright, which would make the rule wanting quantity symbols italic report
      each correct one as an error.

      The list has the page's pictures and drawings in it, and a map can take
      seconds. The fonts are the document's and not the page's, so it is asked
      for only where the text is set in one that no page before had. One that
      did not come with its page's list never does, unless that list failed.
    */
    async function loadPdfPageFonts(page, textContent, asked) {
      const unknown = [...new Set(textContent.items.map(item => item.fontName))].filter(name => name && !asked.has(name) && !page.commonObjs.has(name));
      if (!unknown.length) return;
      try {
        await page.getOperatorList();
        for (const name of unknown) asked.add(name);
      } catch (error) {
        /* Some PDFs have content streams pdf.js cannot walk. The text is still
           extractable; only the character styles are lost. */
        console.warn(`Could not read the fonts on page ${page.pageNumber}.`, error);
      }
    }

    function pdfFontResolver(page, counters) {
      const cache = new Map();
      return name => {
        if (cache.has(name)) return cache.get(name);
        let style = { bold: false, italic: false };
        try {
          if (page.commonObjs.has(name)) {
            style = SkbPdf.fontStyleFromFont(page.commonObjs.get(name), name);
            counters.resolved++;
          } else {
            style = SkbPdf.fontStyleFromName(name);
            counters.missing++;
          }
        } catch (error) {
          style = SkbPdf.fontStyleFromName(name);
          counters.missing++;
        }
        cache.set(name, style);
        return style;
      };
    }

    async function readPdfDocument(file) {
      if (!window.SkbPdf) throw new Error('skbref/js/skb-pdf.js did not load.');
      say('Loading the PDF reader…');
      const pdfjs = await loadPdfJs();
      setProgress(10);
      say('Opening the PDF…');
      const data = new Uint8Array(await file.arrayBuffer());
      let pdf;
      try {
        pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
      } catch (error) {
        throw new Error(error?.name === 'PasswordException'
          ? 'It is protected by a password. Save a copy without one, or open the .docx.'
          : 'It is damaged, or no PDF. If another program opens it, save it there under a new name and open that.');
      }

      const rawPages = [];
      const fonts = { resolved: 0, missing: 0, asked: new Set() };
      let textItems = 0;
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        const textContent = await page.getTextContent();
        await loadPdfPageFonts(page, textContent, fonts.asked);
        const normalised = SkbPdf.itemsFromPdfJs(
          textContent, page.getViewport({ scale: 1 }), pdfFontResolver(page, fonts));
        normalised.pageNumber = number;
        textItems += normalised.items.length;
        rawPages.push(normalised);
        page.cleanup();
        if (number % 5 === 0 || number === pdf.numPages) {
          setProgress(10 + Math.round(22 * number / pdf.numPages));
          say(`Reading page ${number} of ${pdf.numPages}…`);
          await yieldToBrowser();
        }
      }

      /*
        A scanned PDF carries images and no text layer. Analysing it would
        report a document with no references and no citations, which reads as a
        clean bill of health rather than as a file that cannot be checked.
      */
      if (!textItems) {
        throw new Error('This PDF has no text layer — it is most likely a scan. '
          + 'Run optical character recognition on it first, or open the .docx.');
      }

      say('Rebuilding paragraphs…');
      await yieldToBrowser();
      const { paragraphs: rebuilt, diagnostics } = SkbPdf.reconstructDocument(rawPages);
      /*
        If not one font could be read, italic and bold are not merely sparse —
        they are absent, and the checks that read them have to be switched off
        rather than reporting every correct occurrence.
      */
      diagnostics.fontsResolved = fonts.resolved;
      diagnostics.fontLookupsMissed = fonts.missing;
      diagnostics.characterStyles = fonts.resolved > 0;
      console.info('PDF reconstruction', diagnostics);

      const main = [];
      const auxiliary = [];
      for (const paragraph of rebuilt) {
        const language = classifyParagraphLanguage(paragraph.text, { counts: {} });
        const converted = {
          text: paragraph.text,
          fields: [],                 /* a PDF carries no field codes */
          formatSpans: paragraph.formatSpans,
          joins: paragraph.joins,
          style: paragraph.style,
          isInTable: false, numId: '',
          pageNumber: paragraph.pageNumber,
          language: language.language, languageConfidence: language.confidence,
          languageEvidence: language.evidence,
          languageRanges: []
        };
        (paragraph.region === 'footnote' ? auxiliary : main).push(converted);
      }

      /* Locations read as "Page 12, paragraph 3", which is what a reader of
         the PDF itself can actually navigate to. */
      const perPage = new Map();
      const label = paragraph => {
        const count = perPage.get(paragraph.pageNumber) || 0;
        perPage.set(paragraph.pageNumber, count + 1);
        paragraph.localIndex = count;
        paragraph.sourcePart = `pdf/page-${paragraph.pageNumber}`;
        paragraph.sourceLabel = `Page ${paragraph.pageNumber}`;
      };
      main.forEach((paragraph, index) => { paragraph.index = index; label(paragraph); });
      auxiliary.forEach((paragraph, index) => {
        paragraph.index = main.length + index;
        label(paragraph);
        paragraph.sourceLabel = `Footnote, page ${paragraph.pageNumber}`;
      });

      return { paragraphs: main, auxiliaryParagraphs: auxiliary, diagnostics };
    }

    /*
      Everything the PDF path cannot check, stated on the page. A checker that
      quietly skips a rule is worse than one that never had it: the reader has
      no way of knowing the report was not checked for it.
    */
    function formatNoticeHtml(diagnostics) {
      const { paragraphCount, lineCount, pageCount, headingParagraphs, removedRunningLines, multiColumnPages, footnoteParagraphs } = diagnostics;
      const made = [
        `${plural(paragraphCount, 'paragraph')} ${paragraphCount === 1 ? 'was' : 'were'} put together from ${plural(lineCount, 'line')} on ${plural(pageCount, 'page')}, ${plural(headingParagraphs, 'heading')} told by the size of the type.`,
        removedRunningLines ? `${plural(removedRunningLines, 'line')} of running headers and footers ${removedRunningLines === 1 ? 'was' : 'were'} left out.` : '',
        multiColumnPages ? `${plural(multiColumnPages, 'page')} ${multiColumnPages === 1 ? 'was' : 'were'} read as two columns.` : '',
        footnoteParagraphs ? `${plural(footnoteParagraphs, 'footnote')} ${footnoteParagraphs === 1 ? 'was' : 'were'} found.` : ''
      ].filter(Boolean).join(' ');
      return `<p><b>Read from a PDF.</b> A PDF does not say what is a heading, a paragraph or a table: the page works it out from where the words stand. If you have the Word file, check that instead.</p>
        <details><summary>What is not checked in a PDF</summary>
        <ul>
          <li>Hard spaces before %, °C and units: a PDF does not tell them from other spaces.</li>
          <li>Underlining: a PDF only draws it.</li>
          <li>Which citations are Zotero’s: they are all read as typed.</li>
          <li>Tables: their text is read as running text.</li>
          <li>Parentheses that lack their other half: a page or a column may cut a paragraph in two.</li>
          ${diagnostics.characterStyles ? '' : '<li>Italic and bold: none of this PDF’s fonts could be read.</li>'}
        </ul>
        <p>${made}</p></details>`;
    }

    /* The notice over the overview; none for a Word file. */
    function renderFormatNotice(diagnostics) {
      const notice = $('format-notice');
      notice.classList.toggle('show', Boolean(diagnostics));
      notice.innerHTML = diagnostics ? formatNoticeHtml(diagnostics) : '';
    }
