/* ==========================================================================
   THE COLOURED COPY OF AN EDITOR'S TEXT, REPAINTED A LINE AT A TIME

   A model editor is a textarea with a coloured copy of its text under it.
   Recolouring the whole model on every keystroke costs the whole file, and
   the tokeniser is very nearly all of it: with the colouring off the same
   keystroke costs about 1 ms at any size. On facsimile.html's own default
   model, 47 kB, it was 20 ms of main-thread work per keystroke, which fast
   typing and key repeat outrun; rtm.html's 10 kB default was 7 ms. A
   keystroke changes one line, so only that line is tokenised again and only
   that line's element is rewritten -- 8.5 ms and 4 ms measured the same way.

   One <span> per line, each ending in its own newline, so what the <pre>
   lays out is character for character what it laid out before. The painter
   holds what each line was last painted from -- the section as well as the
   text, since the same words colour differently under a different heading.

     const painter = KvotLinePainter.create({
       sectionsOf: (lines) => [...],          // each line's section
       markup: (line, section) => '...',      // one line as markup
     });
     painter.paint(code, textarea.value);     // code: the element in the <pre>
     painter.clear(code);                     // the colouring turned off

   What a line's section is and how a line is coloured are the page's own:
   they are its model language. Used by facsimile.html and rtm.html.

   One global, KvotLinePainter.
   ========================================================================== */
(function (root) {
  'use strict';

  function create({ sectionsOf, markup }) {
    // What each line was last painted from.
    let painted = [];
    let paintedSecs = [];

    /** One line's element, the newline it ends with included. */
    function lineEl(line, section) {
      const el = document.createElement('span');
      /*
        A <pre> swallows one trailing newline and the textarea does not, so the
        last line carries its own newline like every other: without it the two
        scroll out of step at the end of the file.
      */
      el.innerHTML = `${markup(line, section)}\n`;
      return el;
    }

    /** Makes `code` the coloured copy of `text`, painting only the lines that are not as they were. */
    function paint(code, text) {
      const lines = text.split('\n');
      const secs = sectionsOf(lines);
      /*
        What actually moved. Typing sits inside one line, so the run of untouched
        lines above it and the run below it are between them nearly the whole
        file, and comparing those strings is far cheaper than colouring them
        again. Enter, or a cut line, shifts everything below by one -- which is
        why the match is made from both ends rather than only from the top.
      */
      const n = lines.length;
      const m = painted.length;
      // Compared as two arrays rather than as one joined key per line: building
      // those keys allocated a second copy of the whole model on every repaint,
      // which is the cost this is here to avoid.
      const same = (i, j) => lines[i] === painted[j] && secs[i] === paintedSecs[j];
      let head = 0;
      while (head < n && head < m && same(head, head)) head += 1;
      let tail = 0;
      while (tail < n - head && tail < m - head && same(n - 1 - tail, m - 1 - tail)) tail += 1;
      // Out with the lines that changed, in with what they became. Backwards,
      // so an index stays valid until it has been used.
      for (let i = m - tail - 1; i >= head; i -= 1) code.children[i].remove();
      if (n - tail > head) {
        const frag = document.createDocumentFragment();
        for (let i = head; i < n - tail; i += 1) frag.append(lineEl(lines[i], secs[i]));
        code.insertBefore(frag, code.children[head] || null);
      }
      painted = lines;
      paintedSecs = secs;
    }

    /** Empties the copy: the colouring is off. */
    function clear(code) {
      code.textContent = '';
      painted = [];
      paintedSecs = [];
    }

    return { paint, clear };
  }

  root.KvotLinePainter = Object.freeze({ create });
}(typeof self !== 'undefined' ? self : this));
