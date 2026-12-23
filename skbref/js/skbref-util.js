/* ==========================================================================
   SKB REFERENCE CHECKER — util

   What the other modules share: escaping, text with its bold runs, the
   context around a match, where a paragraph is, items grouped or with
   doubles left out, saving a file, a script loaded when it is needed, and
   the pattern of an SKB report number.

   One of the skbref-*.js classic scripts, which share one global scope; the
   four-space indent is deliberate (README-skbref.md says why).
   ========================================================================== */
'use strict';

    /* One implementation, in resources/js/kvot-safe.js. The local copy escaped
       everything but the apostrophe, which is the same gap in an attribute
       written with single quotes as a missing &quot; is in one with double. */
    function escHtml(value){return kvotEscapeHtml(value);}

    /*
      Text with its bold runs kept, everything else escaped. The ranges are
      merged first: an entry assembled from several runs and several paragraphs
      can produce adjacent or overlapping ones, and emitting a <strong> per run
      would nest and leave the markup unbalanced where two overlap.
    */
    function renderTextWithBold(text, ranges) {
      const value = String(text ?? '');
      const merged = (ranges || [])
        .map(range => ({ start: Math.max(0, range.start), end: Math.min(value.length, range.end) }))
        .filter(range => range.end > range.start)
        .sort((first, second) => first.start - second.start)
        .reduce((out, range) => {
          const last = out[out.length - 1];
          if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
          else out.push(range);
          return out;
        }, []);
      if (!merged.length) return escHtml(value);
      let html = '';
      let cursor = 0;
      for (const range of merged) {
        html += escHtml(value.slice(cursor, range.start))
          + `<strong>${escHtml(value.slice(range.start, range.end))}</strong>`;
        cursor = range.end;
      }
      return html + escHtml(value.slice(cursor));
    }
    function plural(count, one, many = `${one}s`) { return `${count.toLocaleString('en')} ${count === 1 ? one : many}`; }
    function truncate(value,length){return value.length>length?`${value.slice(0,length)}…`:value;}
    /* SKB's report series, and a report number: series, year and number,
       "TR-11-01". The rules, and the readers of references and citations. */
    const SKB_REPORT_SERIES = '(?:TR|R|P|IPR|RD|SR|TM|U|F)';
    const SKB_REPORT_NUMBER = String.raw`${SKB_REPORT_SERIES}-\d{2,}-\d+`;

    /*
      A rule's pattern as an expression to search a text with, from place to
      place whatever flags the rule has: one that is not global finds its
      first match over and over. \b is an edge of a word in Swedish too:
      JavaScript's own takes å, ä and ö for no letters, and so finds "är är"
      in "Här är".
    */
    const LETTER_OR_DIGIT = '[\\p{L}\\p{M}\\d_]';
    const WORD_EDGE = `(?:(?<!${LETTER_OR_DIGIT})(?=${LETTER_OR_DIGIT})|(?<=${LETTER_OR_DIGIT})(?!${LETTER_OR_DIGIT}))`;

    /* What a pattern is gone through by: an escape or a class at a time, in
       which \b is something else, and where a group begins and ends. */
    const PATTERN_PARTS = /\\[^]|\[(?:\\[^]|[^\]\\])*\]|\((?:\?<?[!=])?|\)/g;

    /*
      That edge looks both ways at every character, which Safari does twenty
      times as slowly as it searches for a word. So the expression has a
      sieve: the same without its edges, which finds whatever the expression
      finds, and more. A text that nothing of is caught in it needs no closer
      look (ruleMatches). Within "not followed by" an edge taken away would
      find less instead: there what stands by it is taken as never found.
    */
    function ruleExpression(pattern, flags = 'gu') {
      const all = flags.includes('g') ? flags : `${flags}g`;
      if (!/[uv]/.test(flags) || !pattern.includes('\\b')) return new RegExp(pattern, all);
      const groups = [];
      const looser = pattern.replace(PATTERN_PARTS, part => {
        if (part[0] === '(') groups.push(part.endsWith('!'));
        else if (part === ')') groups.pop();
        else if (part === '\\b') return groups.filter(Boolean).length % 2 ? '(?!)' : '(?:)';
        return part;
      });
      const expression = new RegExp(pattern.replace(PATTERN_PARTS, part => part === '\\b' ? WORD_EDGE : part), all);
      return Object.assign(expression, { sieve: new RegExp(looser, flags.replace(/[gy]/g, '')) });
    }

    function escapeRegExp(text) { return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

    /* The text around start..end, radius characters either side, with an
       ellipsis where it was cut. */
    function contextAround(text, start, end, radius) {
      const from = Math.max(0, start - radius);
      const to = Math.min(text.length, end + radius);
      return `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`;
    }

    /*
      Where a paragraph is, as every finding and reference entry records it:
      its index within its part, the part (word/document.xml,
      word/footnotes.xml, pdf/page-4) and the part's name for a reader. A
      paragraph that names no part is in the main document.
    */
    function paragraphPlace(paragraph) {
      return {
        localIndex: paragraph?.localIndex ?? paragraph?.index ?? null,
        sourcePart: paragraph?.sourcePart || 'word/document.xml',
        sourceLabel: paragraph?.sourceLabel || 'Main document'
      };
    }

    /* The items whose key has not been seen before, in their order. */
    function uniqueBy(items, keyOf) {
      const seen = new Set();
      return items.filter(item => {
        const key = keyOf(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    /* Items under one key, in their order: Map key → items. */
    function groupBy(items, keyOf) {
      const groups = new Map();
      for (const item of items) {
        const key = keyOf(item);
        if (groups.has(key)) groups.get(key).push(item); else groups.set(key, [item]);
      }
      return groups;
    }

    /* What a saved file is called: the document's name without its extension
       and with everything but letters, digits, _ and - made a hyphen. */
    function reportBaseName() {
      return (currentFilename || 'skb-reference-report').replace(/\.(?:docx|pdf)$/i, '').replace(/[^a-z0-9_-]+/gi, '-');
    }

    /*
      A script that is needed only now and then, loaded the first time it is
      asked for: one of the site's own, or a library's with the hash its bytes
      must have. One that could not be loaded is asked for again.
    */
    const scriptsLoaded = new Map();
    function loadScript(url, integrity = '') {
      if (!scriptsLoaded.has(url)) {
        scriptsLoaded.set(url, new Promise((resolve, reject) => {
          const element = document.createElement('script');
          element.src = url;
          if (integrity) Object.assign(element, { integrity, crossOrigin: 'anonymous' });
          element.onload = () => resolve();
          element.onerror = () => {
            scriptsLoaded.delete(url);
            element.remove();
            reject(new Error(`Could not load ${url}`));
          };
          document.head.appendChild(element);
        }));
      }
      return scriptsLoaded.get(url);
    }

    /*
      Save content as a file. The link is in the document while it is clicked,
      as Firefox wants, and its address is let go later rather than at once:
      a download that has not started by then can fail, and on a busy computer
      that takes a while.
    */
    function downloadFile(content, type, filename) {
      const url = URL.createObjectURL(new Blob([content], { type }));
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 40000);
    }
